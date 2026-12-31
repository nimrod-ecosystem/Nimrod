// modules/living_village.js — THE LIVING VILLAGE (type 'living_village', row 2.902, beta): your to-do list as the castle village.
//
// Mike, 2026-12-30: "you could just hover over like a person and something would pop up showing you what the thing is on that to-do list. And then you
// could click on that and go into the real to-do list", "the AI could be just hanging out at the park", "for today, what time is sunrise and sunset".
//
// Checked first (register.py --find to-do, village, weather, office; the module catalog): modules/village.js shows a scene and is edited piece by piece;
// modules/ai_office.js draws the AIs in a room. Nothing drew a list as a crowd. What was there does the work: living_village.js lays it out,
// village_kit.js draws it, todo_folder.js reads the list, team_office.js tells of the AIs, sky.js the light and the weather, voice_open.js opens the list.
//
// POINT AT somebody and their task shows. A mouse press opens the real list. A finger or a key has no pointing, so the first press shows the task with a
// button that opens the list. A GROUP'S SIGN opens its tasks as words, which is also how a switch reads them: a stop for every person would be a
// walk of thirty. Any card closes by itself (`cardMs`), so nothing here waits on anybody.
//
// IT ONLY READS the list. NOTHING GOES ANYWHERE: the tasks stay on this page. The picture is drawn again only when something in it changed.
import { registerModule } from '../module.js';
import { createPorts } from '../ports.js';
import { sceneSvg } from '../village_kit.js';
import { castSvg } from '../cast.js';
import { villageOf, villageWords, taskLines, GROUPINGS, VALUES, SHOWN, CLOTHES, STAGE, PERSON } from '../living_village.js';
import { readList, readFromHelper, allow, choose, TODO_DEFAULT_LIST } from '../todo_folder.js';
import { available } from '../user_folders.js';
import { parseTodo } from '../todo_md.js';
import { teamFrom, createTeamFeed, TEAM_EVERY_MS } from '../team_office.js';
import { threadName, whoWords } from '../office_room.js';
import { skyFrom } from '../sky.js';
import { mountScene, NO_WORLD } from '../livescene.js';
import { flashLimit } from '../flash_limit.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { SPEECH_OPEN_TOPIC } from '../input_speech.js';
import { ownerFrom } from '../site_defaults.js';
import { sendToSite } from '../site_feed.js';
import { esc } from '../esc.js';

export const TYPE = 'living_village';
const TITLE = 'Living village';
const themeWord = (t) => t.replace(/([A-Z0-9])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
const shownOptions = [{ value: '', label: 'Nothing (leave it out)' }, ...Object.entries(VALUES).map(([value, v]) => ({ value, label: v.label }))];

// Each number argued (Rule 1), each a setting:
//   most 30: people drawn at once. FOR more: fewer tents. AGAINST: thirty is about what fits two rows without hiding each other, and each is a whole
//            drawing a small computer has to make.
//   everyMs 30 seconds: the list is read again twice a minute, as the To-do panel does.
//   cardMs 20 seconds: long enough to read a group's tasks, and then the picture is back.
export const SETTINGS = [
  { key: 'lists', label: 'Which to-do list', kind: 'text', default: TODO_DEFAULT_LIST, level: 'essential', maxLength: 200, note: 'More than one: their names with commas between.' },
  { key: 'by', label: 'Put the tasks in groups', kind: 'choice', default: 'urgent', level: 'essential', options: Object.entries(GROUPINGS).map(([value, label]) => ({ value, label })) },
  { key: 'clothes', label: 'What the people wear', kind: 'choice', default: 'medieval', level: 'standard', options: CLOTHES.map((value) => ({ value, label: themeWord(value) })) },
  { key: 'ais', label: 'Show the AIs working on this computer', kind: 'toggle', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No', note: 'In wizard’s robes. Only where the AI office can see them too.' },
  { key: 'sky', label: 'The sky follows the time and weather outside', kind: 'toggle', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
  ...Object.entries(SHOWN).map(([id, s]) => ({ key: `shows_${id}`, label: `${s.label}: what they show`, kind: 'choice', default: s.from, level: 'standard', options: shownOptions })),
  { key: 'look', label: 'Look', kind: 'choice', default: 'crafted', level: 'standard', options: [{ value: 'crafted', label: 'Paper and felt' }, { value: 'toon', label: 'Cartoon' }] },
  { key: 'most', label: 'The most people at once', kind: 'number', default: 30, min: 0, max: 60, step: 5, level: 'advanced', note: 'The rest are tents behind their group.' },
  { key: 'moving', label: 'How many of them move', kind: 'number', default: 6, min: 0, max: 20, step: 1, level: 'advanced' },
  { key: 'everyMs', label: 'Read the list again every', kind: 'number', default: 30000, min: 5000, max: 600000, step: 5000, displayScale: 1000, unit: 'seconds', level: 'advanced' },
  { key: 'cardMs', label: 'A card closes by itself after', kind: 'number', default: 20000, min: 3000, max: 120000, step: 1000, displayScale: 1000, unit: 'seconds', level: 'advanced' },
];
export const DEFAULTS = Object.freeze(Object.fromEntries(SETTINGS.map((s) => [s.key, s.default])));
export const PORTS = [
  { id: 'a', direction: 'in', class: 'continuous', type: 'number', range: [0, 100], label: 'The first number (0 to 100)' },
  { id: 'b', direction: 'in', class: 'continuous', type: 'number', range: [0, 100], label: 'The second number (0 to 100)' },
];
/** How many tasks a group's card lists. The rest are in the list itself, one press away. */
const CARD_MOST = 40;
/** A saved row, made safe. PURE. */
export function settingsNow(row = {}) {
  const out = {};
  for (const f of SETTINGS) {
    const v = row?.[f.key];
    if (f.kind === 'number') out[f.key] = v != null && v !== '' && Number.isFinite(Number(v)) ? Math.max(f.min, Math.min(f.max, Number(v))) : f.default;
    else if (f.kind === 'choice') out[f.key] = f.options.some((o) => o.value === v) ? v : f.default;
    else if (f.kind === 'toggle') out[f.key] = typeof v === 'boolean' ? v : f.default;
    else out[f.key] = typeof v === 'string' ? v : f.default;
  }
  return out;
}

const STYLE = `
.lv{position:relative;height:100%;box-sizing:border-box;container-type:size;display:grid;place-items:center;overflow:hidden;color:var(--text)}
.lv-all{position:relative;width:min(100cqw,177.77cqh)}
.lv-place{position:relative;aspect-ratio:16/9;container-type:inline-size}
.lv-signs{position:absolute;inset:0;pointer-events:none;container-type:inline-size}.lv-signs>*{pointer-events:auto}
.lv-art,.lv-art>svg,.lv-rain{position:absolute;inset:0;width:100%;height:100%;display:block}
.lv-rain{overflow:hidden;pointer-events:none}
.lv button{font:inherit;cursor:pointer}
.lv-p{position:absolute;padding:0;border:0;background:none;border-radius:8px}
.lv-p:hover,.lv-p:focus-visible,.lv-p.is-up{outline:3px solid var(--focus,currentColor);outline-offset:-2px;background:color-mix(in srgb,var(--surface) 25%,transparent)}
.lv-g{position:absolute;width:max-content;top:99%;transform:translate(-50%,-100%);min-height:min(44px,8cqw);padding:.15em .5em;border-radius:.5em;border:2px solid var(--border);background:var(--surface);color:var(--text);font-size:clamp(11px,1.9cqw,26px)!important;font-weight:700;line-height:1.1}
.lv-g.is-scan,.lv-card button.is-scan{outline:4px solid var(--scan-ring,var(--highlight));outline-offset:2px}
.lv-pop{position:absolute;z-index:2;pointer-events:none;width:max-content;box-sizing:border-box;max-width:min(24em,60cqw);padding:.4em .7em;border-radius:.6em;border:2px solid var(--border);background:var(--surface);color:var(--text);font-size:clamp(13px,1.8cqw,24px);transform:translate(-50%,-100%)}
.lv-pop small,.lv-card small{display:block;color:var(--text-muted)}
.lv-card{position:absolute;z-index:3;inset:6cqh 50% auto auto;transform:translateX(50%);box-sizing:border-box;width:min(94cqw,34em);max-height:88cqh;overflow:auto;padding:.8em 1em;border-radius:.8em;border:2px solid var(--border);background:var(--surface);color:var(--text)}
.lv-card h3{margin:0 0 .3em}.lv-card ul{margin:.4em 0;padding-left:1.2em}.lv-card button{min-height:44px;margin:.4em .5em 0 0;padding:.3em .9em;border-radius:.6em;border:2px solid var(--border);background:var(--surface-raised,var(--surface));color:var(--text)}
.lv-note{position:absolute;z-index:2;left:50%;top:6%;transform:translateX(-50%);margin:0;padding:.5em 1em;border-radius:.6em;background:var(--surface);color:var(--text);max-width:90%}
@container (max-width:759px){
 .lv{overflow:auto}
 .lv-signs{position:static;container-type:normal;display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding:8px}
 .lv-g{position:static;transform:none;min-height:44px;max-width:none!important;font-size:16px!important}
}
.lv-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);margin:0}
`;
let drawnHere = 0;
const pc = (n, of) => `${Math.round((n / of) * 10000) / 100}%`;

registerModule(
  { type: TYPE, title: TITLE, core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'your to-do list as a castle village: one person for each task, and flowers for what is done',
    ports: PORTS, settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx, doc = mount.ownerDocument;
    const now = () => new Date(typeof ctx.now === 'function' ? ctx.now() : Date.now());
    const goTo = ctx.navigate || ((url) => { doc.defaultView.location.href = url; });
    let cfg = settingsNow(), tasks = [], listState = '', threads = null, owner = false, reading = null;
    const wired = {};
    let root = null, walk = null, ports = null, feed = null, rain = null, place = null, drawn = '', card = null, from = null, up = null;
    const uid = `lv${++drawnHere}`;
    let signedIn = false, noHelper = false, helped = false, noted = '';
    let given = false;               // a suite has handed in its own tasks, so the folder is left alone
    let listTimer = null, cardTimer = null, soonTimer = null, dead = false, hidden = false, touched = false, asked = null;
    const offs = [];
    const $ = (s) => root?.querySelector(s);

    const skyNow = () => {
      if (!cfg.sky) return { time: 'day', weather: null };
      let at = null; try { at = ctx.myPlace?.get?.() || null; } catch { at = null; }
      return skyFrom(at ? { ...reading, lat: at.lat, lon: at.lon } : reading, { now: now().getTime() });
    };
    function draw() {
      soonTimer = null;
      if (dead || hidden || !root) return;
      const sky = skyNow();
      place = villageOf({ tasks, threads: cfg.ais ? threads : null, wired, by: cfg.by, most: cfg.most, moving: cfg.moving, clothes: cfg.clothes, look: cfg.look, today: now(),
        time: sky.time === 'night' ? 'night' : sky.time === 'dawn' || sky.time === 'dusk' ? 'evening' : 'day', weather: sky.weather,
        shows: Object.fromEntries(Object.keys(SHOWN).map((id) => [id, cfg[`shows_${id}`]])) });
      const key = JSON.stringify([place.recipe, place.groups.map((g) => [g.key, g.label, g.count, g.each])]);
      if (key !== drawn) {
        drawn = key; hush();
        $('.lv-art').innerHTML = sceneSvg(place.recipe, { castSvg, assetBase: '/design-assets/' }).replace('role="img"', 'aria-hidden="true"').replace(/vg-(sky|grain)/g, `${uid}-$1`);     // its own names: two villages on a page took the first one's sky
        $('.lv-people').innerHTML = place.people.map((p, i) => `<button type="button" class="lv-p" tabindex="-1" data-lv-p="${i}" aria-label="${esc(linesOf(p)[0])}" style="left:${pc(p.x - PERSON.w / 2, STAGE.w)};top:${pc(p.y - PERSON.h, STAGE.h)};width:${pc(PERSON.w, STAGE.w)};height:${pc(PERSON.h, STAGE.h)}"></button>`).join('');
        $('.lv-signs').innerHTML = place.groups.map((g) => `<button type="button" class="lv-g" data-lv-g="${esc(g.key)}" style="left:${pc(g.x, STAGE.w)};max-width:${pc(g.w - 8, STAGE.w)}">${esc(g.label)} ${g.count}</button>`).join('');
        $('.lv-sr').textContent = villageWords(place);
      }
      const falls = { rain: 'rain', storm: 'rain', snow: 'snow', fog: 'fog' }[sky.weather];
      if (falls && !rain) rain = mountScene($('.lv-rain'), { scene: NO_WORLD, overlays: [falls], flashLimit: () => flashLimit(ctx) });
      else if (rain) rain.set({ overlays: falls ? [falls] : [] });
      note();
    }
    const soon = () => { if (!dead && soonTimer == null) soonTimer = setTimeout(draw, 250); };     // several things changing at once are one drawing

    function note() {
      const el = $('.lv-note'), ask = listState === 'ask';
      const none = listState === 'none', canPick = none && (ctx.canPickFolder ?? available(doc.defaultView));
      const words = ask ? 'This browser needs a press before it can read your to-do list.' : canPick ? 'This browser has not been shown your Nimrod folder yet. Each browser needs that once.'
        : none ? 'Your to-do list is a file in your Nimrod folder, and this browser cannot open folders.'
        : listState === 'error' || listState === 'too-big' ? 'Your to-do list could not be read just now.' : listState && !tasks.length ? 'There is nothing on your to-do list yet.' : '';
      const html = words ? `${esc(words)}${ask ? ' <button type="button" data-lv-allow>Allow it</button>' : canPick ? ' <button type="button" data-lv-choose>Choose the folder</button>' : ''}` : '';
      if (noted !== html) { noted = html; el.innerHTML = html; }
      el.hidden = !words;
    }
    /** The words for somebody in the village. A session's title is known only while the site's owner is signed in. */
    const linesOf = (p) => (p.thread ? [`AI: ${threadName(p.thread)}`, whoWords(p.thread)] : taskLines(p.task));
    const linesHtml = (p) => { const [a, ...more] = linesOf(p); return `${esc(a)}${more.map((m) => `<small>${esc(m)}</small>`).join('')}`; };

    function hush() { up = null; const pop = $('.lv-pop'); if (pop) pop.hidden = true; root?.querySelectorAll('.is-up').forEach((e) => e.classList.remove('is-up')); }
    function pointAt(i) {
      const p = place?.people[i], pop = $('.lv-pop'); if (!p || up === i) return;
      hush(); up = i;
      pop.innerHTML = linesHtml(p); pop.hidden = false;
      pop.style.left = `clamp(min(12em, 30cqw), ${pc(p.x, STAGE.w)}, calc(100% - min(12em, 30cqw)))`; pop.style.top = pc(p.y - PERSON.h - 8, STAGE.h);
      $(`[data-lv-p="${i}"]`)?.classList.add('is-up');
    }
    function shut() { clearTimeout(cardTimer); cardTimer = null; card = null;
      const el = $('.lv-card'), lit = !!el?.querySelector('.is-scan');
      if (el) { el.hidden = true; el.innerHTML = ''; }
      walk?.light(lit ? [...root.querySelectorAll('.lv-g')].find((b) => b.dataset.lvG === from) : null);     // back to the sign it came from
    }
    function show(title, body, list) {
      hush();
      const el = $('.lv-card'), lit = $('.lv-g.is-scan'); card = title; from = lit?.dataset.lvG || null;
      el.innerHTML = `<h3>${esc(title)}</h3>${list ? '<button type="button" data-lv-open>Open the to-do list</button>' : ''}<button type="button" data-lv-shut>Close</button>${body}`;     // the buttons first: under forty tasks they were a scroll away
      el.hidden = false; el.scrollTop = 0;
      walk?.light(lit ? el.querySelector('button') : null);
      clearTimeout(cardTimer); cardTimer = setTimeout(shut, cfg.cardMs);
    }
    function openGroup(key) {
      const g = place?.groups.find((x) => x.key === key); if (!g) return;
      const rows = g.threads ? place.groups.find((x) => x.key === key).threads.map((thread) => ({ thread })) : g.tasks.map((task) => ({ task }));
      const more = rows.length - CARD_MOST;
      show(`${g.label}: ${g.count}`, `${g.tents ? `<small>Each tent is up to ${g.each} more.</small>` : ''}<ul>${rows.slice(0, CARD_MOST).map((r) => `<li>${linesHtml(r)}</li>`).join('')}</ul>${more > 0 ? `<small>And ${more} more.</small>` : ''}`, !g.threads);
    }
    const names = () => cfg.lists.split(',').map((s) => s.trim()).filter(Boolean);
    function openList(list = names()[0]) {
      let taken = false;
      shut();
      try { (ctx.rootBus || bus)?.publish?.(SPEECH_OPEN_TOPIC, { module: 'todo', place: 'full', source: TYPE, backTo: TITLE, settings: { list }, claim: () => { taken = true; } }); } catch (err) { console.error('living village: open', err); }
      if (!taken) goTo(`/modules?m=todo&from=${TYPE}`);              // nobody answered: not a screen, so the list's own page opens
    }

    async function read() {
      clearTimeout(listTimer);
      if (!hidden) {
        const got = await Promise.all(names().map(async (name) => {
          let r; try { r = await readList(name, { store: ctx.folderStore || undefined }); } catch { r = { state: 'error', text: '' }; }
          // A browser that cannot read the folder asks the helper, for somebody signed in. One that has not answered yet is not asked again until the page opens again.
          if ((r.state === 'none' || r.state === 'ask') && signedIn && !noHelper) {
            const h = await readFromHelper(name, { user: ctx.user || null, ...(ctx.fetchImpl ? { fetchImpl: ctx.fetchImpl } : {}) });
            if (h) { r = h; helped = true; } else if (!helped) noHelper = true;
          }
          return { name, ...r };
        }));
        if (dead || given) return;
        tasks = got.flatMap((r) => (r.state === 'ok' ? parseTodo(r.text).tasks.map((t) => ({ ...t, list: r.name, key: `${r.name}/${t.id || t.text}` })) : []));
        listState = got.find((r) => r.state !== 'ok' && r.state !== 'empty')?.state || (got.length ? 'ok' : 'empty');
        soon();
      }
      clearTimeout(listTimer); listTimer = setTimeout(read, cfg.everyMs);
    }
    /** With a place set and no Weather panel to tell us, the Weather module runs here unseen, on a bus of its own. */
    async function askWeather() {
      let at = null; try { at = ctx.myPlace?.get?.() || null; } catch { at = null; }
      if (asked || dead || reading || !cfg.sky || !at) return;
      asked = {};
      try {
        const [{ mountThing }, { createBus }] = await Promise.all([import('../room_things.js'), import('../bus.js'), import('./weather.js')]);
        if (dead) return;
        const own = createBus();
        own.subscribe('weather/now', heard);
        const made = await mountThing(ctx, { key: `${ctx.instanceId || TYPE}-sky`, type: 'weather', box: doc.createElement('div'), thing: null, bus: own });
        if (dead) made.instance.destroy(); else asked = made;
      } catch (err) { console.error('living village: the weather', err); }
    }
    const heard = (w) => { if (w && typeof w === 'object') { reading = { ...w, at: Number.isFinite(w.at) ? w.at : now().getTime() }; soon(); } };

    const onClick = (e) => {
      const el = e.target.closest?.('button'); if (!el || !root.contains(el)) return;
      if (el.hasAttribute('data-lv-shut')) shut();
      else if (el.hasAttribute('data-lv-open')) openList();
      else if (el.hasAttribute('data-lv-allow')) allow({ store: ctx.folderStore || undefined }).then(read);
      else if (el.hasAttribute('data-lv-choose')) choose({ store: ctx.folderStore || null }).then((ok) => { if (ok) read(); });
      else if (el.dataset.lvG) openGroup(el.dataset.lvG);
      else if (el.dataset.lvP) {
        const p = place.people[Number(el.dataset.lvP)]; if (!p) return;
        if (p.task && !touched) openList(p.task.list); else show(p.thread ? 'AI' : 'Task', `<p>${linesHtml(p)}</p>`, !!p.task);
      }
    };
    const onOver = (e) => { const el = e.target.closest?.('[data-lv-p]'); if (el && !card) pointAt(Number(el.dataset.lvP)); else if (!el) hush(); };
    const onDown = (e) => { touched = e.pointerType !== 'mouse'; };
    const onKey = (e) => { if (e.key === 'Escape' && card) { e.stopPropagation(); shut(); } };

    return {
      init() {
        mount.innerHTML = `<style>${STYLE}</style><div class="lv" role="group" aria-label="${TITLE}"><p class="lv-sr" role="status"></p><div class="lv-all"><div class="lv-place"><div class="lv-art"></div><div class="lv-rain" aria-hidden="true"></div>`
          + '<div class="lv-people"></div><div class="lv-pop" hidden></div><p class="lv-note" hidden></p></div><div class="lv-signs"></div></div><div class="lv-card" role="dialog" aria-label="Tasks" hidden></div></div>';
        root = mount.querySelector('.lv');
        cfg = settingsNow(state?.get?.());
        walk = createControlWalk(root, { selector: 'button:not(.lv-p)', within: () => (card ? $('.lv-card') : null) });
        offs.push(bindWalk(bus, TYPE, walk));
        const off = state?.subscribe?.((s) => { const was = cfg; cfg = settingsNow(s); if (was.lists !== cfg.lists || was.everyMs !== cfg.everyMs) read(); askWeather(); soon(); });
        if (typeof off === 'function') offs.push(off);
        ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: PORTS } });
        for (const p of PORTS) ports.on(p.id, (v) => { wired[p.id] = Number(v); soon(); });
        offs.push(bus.subscribe('weather/now', heard));
        try { bus.publish('weather/ask', {}); } catch { /* no weather here */ }
        askWeather();
        feed = createTeamFeed({ address: teamFrom(), stations: [], every: TEAM_EVERY_MS, names: () => owner, onView: (v) => { threads = v?.threads || null; soon(); } });
        feed.start();
        sendToSite('GET', '/api/me', undefined, { user: ctx.user || null, ...(ctx.fetchImpl ? { fetchImpl: ctx.fetchImpl } : {}) }).then((r) => {
          owner = r.ok && ownerFrom(r.body); signedIn = r.ok && r.body?.signed_in === true;
          if (signedIn && (listState === 'none' || listState === 'ask')) read();
        }).catch(() => { /* nobody signed in */ });
        root.addEventListener('click', onClick); root.addEventListener('pointerover', onOver); root.addEventListener('pointerleave', hush);
        root.addEventListener('pointerdown', onDown); root.addEventListener('keydown', onKey);
        draw(); read();
      },
      onHide() { hidden = true; hush(); try { state?.flush?.(); } catch { /* fine */ } },
      onShow() { hidden = false; read(); soon(); },
      destroy() {
        dead = true;
        for (const t of [listTimer, cardTimer, soonTimer]) clearTimeout(t);
        for (const off of offs.splice(0)) { try { off?.(); } catch { /* gone */ } }
        try { feed?.stop(); } catch { /* gone */ }
        try { ports?.dispose(); } catch { /* gone */ }
        try { rain?.destroy?.(); } catch { /* gone */ }
        try { asked?.instance?.destroy(); } catch { /* gone */ }
        walk?.destroy?.(); mount.innerHTML = '';
      },
      __probe: () => ({ place, card, up, listState, draw, give(list, team = null) { given = true; tasks = list; threads = team; listState = 'ok'; draw(); } }),
    };
  },
);
