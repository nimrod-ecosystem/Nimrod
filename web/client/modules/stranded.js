// modules/stranded.js — STRANDED IN TIME: THE PANEL (row 2.881, beta). The rules are ../stranded.js, the picture is ../stranded_map.js.
//
// A turn-based camp: a time machine breaks in some year, you say who does what, you build, and you press Next season. The camp is always there; beside it are four
// pages, People, Build, Charts, and This place, so that no page is long to go through on one switch. Next season is first on all of them.
//
// NOTHING RUNS ON A CLOCK, and one press of Next season can be taken back, since it is easy to press by accident and there is no other undo.
// THE CHARTS are of this game and are drawn here. ARGUED, against sending them to the Data dashboard's own panels (data_hub.js): that hub is one choice to a page
// and holds somebody's own records, and its dates have no BC. A way for a panel to offer its numbers to Charts is the better answer, and is a change to those files.
// THE NEWS is from the checked research (history_hub.js `historyItems`), facts only, and says its own date: a line near the year, not made up for the game.
import { registerModule } from '../module.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { sharedResearch } from '../research_load.js';
import { itemLine, whenKnownWords } from '../research_index.js';
import { historyItems } from '../history_hub.js';
import { createWordLevel } from '../word_filter.js';
import { keepStats } from '../kept_stats.js';
import { esc } from '../esc.js';
import * as S from '../stranded.js';
import { campSvg, spotWords } from '../stranded_map.js';

export const TYPE = 'stranded';
export const TITLE = 'Stranded in Time';
// `level` gentle, ARGUED: the first game somebody plays should be one they can win while they learn it. AGAINST: somebody who plays these a lot will want Regular, and
// it is one press away. `news` on: it is the history in it.
export const DEFAULTS = Object.freeze({ level: 'gentle', news: true, sayAloud: false });
export const SETTINGS = [
  { key: 'level', label: 'How hard', kind: 'choice', default: 'gentle', level: 'essential', options: Object.entries(S.LEVELS).map(([value, l]) => ({ value, label: l.label })),
    note: 'Gentle needs fewer machine parts, and trouble does half the harm. It counts from the next landing.' },
  { key: 'news', label: 'Real history from about that year', default: true, level: 'standard', onLabel: 'Show', offLabel: 'Hide' },
  { key: 'sayAloud', label: 'Say what happened each season', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No' },
];
export const PAGES = Object.freeze([['people', 'People'], ['build', 'Build'], ['charts', 'Charts'], ['place', 'This place']]);

const btn = (act, label, more = '') => `<button type="button" class="n-btn${/is-go/.test(more) ? ' is-go' : ''}" data-act="${esc(act)}"${more.replace('is-go', '')}>${label}</button>`;
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** One bar a row, all in one color, each with its number. `rows`: [{ label, n, note? }]. Pure. */
export function barsHtml(rows, { most = Math.max(1, ...rows.map((r) => r.n)) } = {}) {
  return `<div class="st-bars">${rows.map((r) => `<div class="st-bar" title="${esc(`${r.label}: ${r.n}`)}"><span>${esc(r.label)}</span><i><b style="width:${((100 * r.n) / most).toFixed(1)}%"></b></i><em>${r.n}</em></div>`).join('')}</div>`;
}
/** One line over the seasons played. Pure. */
export function lineSvg(log, key, label) {
  const W = 320, H = 110, L = 30, R = 10, T = 10, B = 24, all = S.NUMBERS.seasons, top = Math.max(4, ...log.map((r) => r[key]));
  const x = (i) => L + ((W - L - R) * i) / (all - 1), y = (v) => H - B - ((H - T - B) * v) / top;
  const years = [0, 4, 8].filter((i) => i < all).map((i) => `<line x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${H - B}" class="st-grid"/><text x="${x(i)}" y="${H - 7}">Year ${i / 4 + 1}</text>`).join('');
  return `<svg class="st-line" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${label}, season by season: ${log.map((r) => r[key]).join(', ')}`)}">${years}`
    + `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" class="st-base"/><text x="${L - 5}" y="${y(0) + 4}" class="st-end">0</text><text x="${L - 5}" y="${y(top) + 8}" class="st-end">${top}</text>`
    + `<polyline points="${log.map((r, i) => `${x(i).toFixed(1)},${y(r[key]).toFixed(1)}`).join(' ')}"/>`
    + log.map((r, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(r[key]).toFixed(1)}" r="4"><title>${esc(`${S.SEASONS[i % 4]}, year ${Math.floor(i / 4) + 1}: ${r[key]}`)}</title></circle>`).join('') + '</svg>';
}
/** The whole Charts page. Pure. */
export function chartsHtml(g) {
  const sum = (k) => g.log.reduce((n, r) => n + r[k], 0);
  const work = S.JOBS.map((j) => ({ label: j.label, n: g.jobs[j.id] })).concat(S.idle(g) ? [{ label: 'Nothing yet', n: S.idle(g) }] : []);
  const head = `<h3>Who is doing what</h3>${barsHtml(work)}`;
  if (!g.log.length) return `${head}<p>The other charts start after the first season.</p>`;
  return `${head}<h3>Where the food went</h3>${barsHtml([{ label: 'Came in', n: sum('came') }, { label: 'Eaten', n: sum('ate') }, { label: 'Lost or given', n: sum('lost') }])}`
    + `<h3>Food in store</h3>${lineSvg(g.log, 'food', 'Food in store')}<h3>Machine parts</h3>${lineSvg(g.log, 'parts', 'Machine parts')}`
    + `<details><summary>The numbers</summary><div class="st-scroll"><table><tr><th>Season</th><th>People</th><th>Food</th><th>Wood</th><th>Goods</th><th>Parts</th></tr>`
    + g.log.map((r, i) => `<tr><th>${S.SEASONS[i % 4]}, year ${Math.floor(i / 4) + 1}</th>${['people', 'food', 'wood', 'goods', 'parts'].map((k) => `<td>${r[k]}</td>`).join('')}</tr>`).join('') + '</table></div></details>';
}

registerModule(
  { type: TYPE, title: TITLE, core: 'new',
    description: 'A time machine breaks and leaves you in some year of history. Run a small camp season by season, and make the parts to jump again.',
    dependsOn: 'local', importance: 'optional', settings: SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const rand = ctx.rand || Math.random;
    const words = createWordLevel({ makeState: ctx.makeState, who: ctx });
    let cfg = { ...DEFAULTS }, g = null, was = null, stats = {}, been = [];
    let page = 'people', asking = null, carry = null, jumps = 0, picking = false, sure = false, note = '', typed = '';
    let index = null, facts = null, root = null, walk = null, spoken = null, dead = false;
    const offs = [];

    const save = (patch) => { try { state?.set?.(patch); } catch (err) { console.error('stranded: save', err); } };
    const keep = () => save({ game: g, before: was, carry, jumps, stats, been });
    function read(row) {
      const r = row || {};
      cfg = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, r[k] === undefined ? DEFAULTS[k] : r[k]]));
      if (!S.LEVELS[cfg.level]) cfg.level = DEFAULTS.level;
      g = S.readSaved(r.game); was = g ? S.readSaved(r.before) : null;
      carry = S.CARRY.some((c) => c.id === r.carry) ? r.carry : null; jumps = Number.isInteger(r.jumps) && r.jumps > 0 ? r.jumps : 0;
      stats = keepStats(stats, r.stats); been = Array.isArray(r.been) ? r.been.filter((id) => S.ERAS.some((e) => e.id === id)) : [];
      if (asking && (!g || g.making || !g.offers.includes(asking))) asking = null;
    }
    function say(text) {
      if (!cfg.sayAloud || !ctx.output?.say) return;
      try { if (spoken && ctx.output.cancel) ctx.output.cancel(spoken); spoken = ctx.output.say(text, { source: TYPE }); } catch (err) { console.error('stranded: say', err); }
    }

    function land(eraId) {
      g = S.newGame({ era: eraId, seed: Math.floor(rand() * 0xffffffff), level: cfg.level, carry, jumps });
      was = null; carry = null; page = 'people'; note = ''; typed = '';
      if (!been.includes(eraId)) been = [...been, eraId];
      stats = keepStats(stats, { landings: (stats.landings || 0) + 1 });
      keep(); render();
      const e = S.eraById(eraId); say(`${e.when}. ${e.place}. ${e.about}`);
    }
    function randomEra() {
      // Somewhere new while there is somewhere new, and never the same place twice running.
      const fresh = S.ERAS.filter((e) => !been.includes(e.id)), some = fresh.length ? fresh : S.ERAS.filter((e) => e.id !== been.at(-1));
      land(some[Math.floor(rand() * some.length)].id);
    }
    function nextSeason() {
      was = g; g = S.season(g); asking = null; note = '';
      if (g.over === 'away') { jumps += 1; stats = keepStats(stats, { jumps: (stats.jumps || 0) + 1, inARow: jumps }); }
      keep(); render();
      say([...g.told, g.over ? S.ENDINGS[g.over].title : `Now it is ${S.seasonName(g).toLowerCase()}. ${S.warningOf(g)}`].join(' '));
    }
    function act(key) {
      if (dead) return;
      const [what, arg, by] = key.split(':'), wasSure = sure;
      sure = false;
      if (!g) {
        if (what === 'random') { randomEra(); return; }
        if (what === 'era') { land(arg); return; }
        if (what === 'pick') picking = !picking;
        if (what === 'year') {
          const y = S.readYear(typed);
          if (y == null) note = 'Type a year, like 1200 BC or 1943.';
          else { land(S.eraNear(y).id); return; }
        }
        render(); return;
      }
      switch (what) {
        case 'season': if (!g.over) nextSeason(); return;
        case 'undo': if (was) { if (g.over === 'away') jumps = Math.max(0, jumps - 1); g = was; was = null; keep(); } break;
        case 'page': page = arg; asking = null; break;
        case 'job': g = S.setJob(g, arg, Number(by)); keep(); break;
        case 'put': asking = arg; break;
        case 'cancel': asking = null; break;
        case 'plot': g = S.startBuilding(g, asking, Number(arg)); asking = null; keep(); break;
        case 'carry': carry = arg; g = null; was = null; keep(); break;
        case 'again': g = null; was = null; carry = null; jumps = 0; keep(); break;
        case 'over': if (!wasSure) sure = true; else { g = null; was = null; carry = null; jumps = 0; keep(); } break;
        default: return;
      }
      render();
    }

    // ---- drawing ---------------------------------------------------------------------------------------------------------
    function startHtml() {
      const took = S.CARRY.find((c) => c.id === carry);
      return `<div class="st-start"><h2>${TITLE}</h2>`
        + (took ? `<p>You are between years, with ${esc(took.label.toLowerCase())}. ${jumps > 1 ? `That is ${jumps} jumps in a row.` : ''} Where to?</p>`
          : '<p>Your time machine has broken down, and it is about to drop you in some year of history. Look after your people through the seasons, get on with the neighbors, and make the parts to jump again.</p>')
        + `<div class="st-row">${btn('random', 'Land anywhere', 'is-go')}${btn('pick', picking ? 'Hide the years' : 'Pick a year', ` aria-expanded="${picking}"`)}</div>`
        + (picking ? `<div class="st-eras">${S.ERAS.map((e) => btn(`era:${e.id}`, `<b>${esc(e.when)}</b> ${esc(e.place)}${been.includes(e.id) ? ' (you have been here)' : ''}`)).join('')}</div>`
          + `<div class="st-row"><label>Or type any year <input type="text" maxlength="12" value="${esc(typed)}" placeholder="1200 BC"></label>${btn('year', 'Go to the nearest one')}</div>` : '')
        + (note ? `<p role="status">${esc(note)}</p>` : '')
        + (stats.jumps ? `<p>${many(stats.jumps, 'jump')} made, and ${been.length} of ${S.ERAS.length} places seen.</p>` : '') + '</div>';
    }
    function peopleHtml() {
      const free = S.idle(g);
      return `<p>${free ? `<b>${many(free, 'person has', 'people have')} nothing to do.</b>` : 'Everybody has something to do.'}</p>`
        + S.JOBS.map((j) => { const n = g.jobs[j.id], full = j.id === 'farm' && n >= S.NUMBERS.fieldMost;
          return `<div class="st-job"><div><b>${esc(j.label)}</b><small>${esc(j.id === 'farm' && S.seasonName(g) === 'Winter' ? 'Nothing grows in winter.' : j.id === 'build' && !g.making ? 'Nothing is being built. Pick something on the Build page.' : full ? 'The field has room for no more.' : j.does)}</small></div>`
            + btn(`job:${j.id}:-1`, '−', ` aria-label="One fewer: ${esc(j.label)}"${n ? '' : ' disabled'}`) + `<output>${n}</output>`
            + btn(`job:${j.id}:1`, '+', ` aria-label="One more: ${esc(j.label)}"${free && !full ? '' : ' disabled'}`) + '</div>'; }).join('');
    }
    function buildHtml() {
      const era = S.eraById(g.era);
      if (asking) {
        const b = S.buildingById(asking);
        return `<h3>Where does it go?</h3><p>${esc(S.nameIn(era, asking))} goes up faster beside the ${esc(b.likes)}. The numbers are on the map.</p><div class="st-eras">`
          + S.freePlots(g).map((p, i) => { const good = spotWords(asking, p); return btn(`plot:${p}`, `<b>${i + 1}</b>${good ? ` ${esc(good)}` : ''}`); }).join('') + btn('cancel', 'Never mind') + '</div>';
      }
      const made = g.built.length ? `<h3>Built</h3><ul>${g.built.map((b) => `<li>${esc(S.nameIn(era, b.id))}: ${esc(S.buildingById(b.id).does)}</li>`).join('')}</ul>` : '';
      if (g.making) return `<p><b>${esc(S.nameIn(era, g.making.id))}</b> needs ${many(g.making.left, 'more season of work', 'more seasons of work')}. One person does one in a season, and ${g.jobs.build === 1 ? 'one person is' : `${g.jobs.build} people are`} on it.</p>${made}`;
      return `<p>Pick one. There will be others to pick from next season.</p><div class="st-eras">${g.offers.map((id) => { const b = S.buildingById(id);
        return btn(`put:${id}`, `<b>${esc(S.nameIn(era, id))}</b> ${esc(b.does)} <small>${b.wood} wood, ${b.work} seasons of work${g.wood < b.wood ? '. Not enough wood yet' : ''}</small>`, g.wood < b.wood || !S.freePlots(g).length ? ' disabled' : ''); }).join('')}</div>${made}`;
    }
    function placeHtml() {
      const e = S.eraById(g.era);
      facts ||= index && cfg.news ? historyItems(index, { wordsAllowed: words.get() }) : null;
      const item = facts && S.newsFor(facts, e.year, g.season);
      return `<h3>${esc(e.when)}, ${esc(e.place)}</h3><p>${esc(e.about)}</p>`
        + (item ? `<h3>Around that time</h3><p>${esc(itemLine(item))} <small>(${esc(whenKnownWords(item.when))})</small></p>` : '')
        + `<p><a href="https://en.wikipedia.org/wiki/${encodeURIComponent(e.page)}" target="_blank" rel="noopener">Read about it on Wikipedia</a></p>`
        + '<p>The place and the date are real. Your camp, its weather, and the neighbors’ share are made up for the game.</p>'
        + `<div class="st-row">${btn('over', sure ? 'Press again to leave this camp for good' : 'Start over somewhere else')}</div>`;
    }
    function endHtml() {
      const end = S.ENDINGS[g.over];
      return `<h2>${esc(end.title)}</h2>${g.told.map((t) => `<p>${esc(t)}</p>`).join('')}<p>${esc(end.words)}</p>`
        + (g.over === 'away' ? `<div class="st-eras">${S.CARRY.map((c) => btn(`carry:${c.id}`, `<b>${esc(c.label)}</b> ${esc(c.does)}`)).join('')}</div>` : `<div class="st-row">${btn('again', 'Start again', 'is-go')}</div>`)
        + `<div class="st-row">${was ? btn('undo', 'Take the last season back') : ''}</div>${chartsHtml(g)}`;
    }
    function gameHtml() {
      const x = S.expected(g), fall = S.seasonName(g) === 'Fall', stock = [['People', g.people], ['Food', g.food], ['Wood', g.wood], ['Goods', g.goods], ['Machine', `${g.parts} of ${g.need}`]];
      const top = `<div class="st-top"><b>${S.seasonName(g)}, year ${S.yearNo(g)}</b> <span>${esc(S.eraById(g.era).when)}</span>${stock.map(([k, v]) => `<span class="st-stock">${k} <b>${v}</b></span>`).join('')}</div>`;
      const pic = `<div class="st-pic">${campSvg(g, { asking })}</div>`;
      if (g.over) return `${top}<div class="st-mid">${pic}<div class="st-side">${endHtml()}</div></div>`;
      const news = (g.log.length ? g.told : [`You are in ${S.eraById(g.era).place}. ${S.eraById(g.era).about}`]).map((t) => `<li>${esc(t)}</li>`).join('');
      const eat = `${g.people} food will be eaten${x.warm ? `, and ${x.warm} wood burned to keep warm` : ''}.`;
      const owe = `The neighbors come for ${S.shareOf(g)} ${fall ? 'this season' : S.seasonName(g) === 'Winter' ? 'again next fall' : 'in fall'}, in goods or food, for the use of the land.`;
      return `${top}<div class="st-mid">${pic}<div class="st-side"><ul class="st-told" role="status">${news}</ul><p class="st-warn"><b>This season:</b> ${esc(S.warningOf(g))} ${eat} ${owe}</p>`
        + `<div class="st-row">${btn('season', 'Next season', 'is-go')}${was ? btn('undo', 'Take that back') : ''}<small>${many(S.seasonsLeft(g), 'season')} until the battery is flat</small></div>`
        + `<div class="st-row st-pages">${PAGES.map(([id, label]) => btn(`page:${id}`, label, ` aria-pressed="${page === id}"`)).join('')}</div>`
        + `<div class="st-page">${{ people: peopleHtml, build: buildHtml, charts: () => chartsHtml(g), place: placeHtml }[page]()}</div></div></div>`;
    }
    function render() {
      if (dead || !root) return;
      const at = (el) => (!el || !root.contains(el) ? null : el.dataset?.act || (el.tagName === 'INPUT' ? 'input' : null));
      const lit = at(walk?.current()), focused = at(document.activeElement), top = root.querySelector('.st-side')?.scrollTop || 0;
      const view = `${g ? g.over || page : 'start'}|${asking || ''}`, same = root.dataset.view === view;
      root.dataset.view = view;
      root.innerHTML = g ? gameHtml() : startHtml();
      const side = root.querySelector('.st-side'); if (side && same) side.scrollTop = top;
      // The light and the keyboard stay on the button they were on; when it is gone or grayed out, they go to the first one.
      const find = (k) => [...root.querySelectorAll('[data-act],input')].find((el) => at(el) === k && !el.disabled) || root.querySelector('[data-act]:not([disabled])');
      if (lit) walk.light(find(lit));
      if (focused) { try { find(focused)?.focus({ preventScroll: true }); } catch { /* gone */ } }
    }

    const onClick = (e) => {
      const t = e.target instanceof Element ? e.target : null, b = t?.closest('[data-act]');
      if (b && root.contains(b)) { if (!b.disabled) act(b.dataset.act); return; }
      // A free plot pressed on the map itself, while a place is being chosen.
      const pid = asking && (t?.closest('.st-no')?.dataset.plot || /^plot(\d+)\./.exec(t?.closest('[data-pid]')?.dataset.pid || '')?.[1]);
      if (pid && S.freePlots(g).includes(Number(pid))) act(`plot:${pid}`);
    };
    const onInput = (e) => { if (e.target.tagName === 'INPUT') typed = e.target.value; };
    const onKey = (e) => { if (e.target?.tagName !== 'INPUT') return; e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); act('year'); } };
    const shape = () => JSON.stringify([cfg, g, was, carry, jumps, been, stats]);

    return {
      __probe: () => ({ page, asking, game: g, before: was, carry, jumps, stats, been, cfg: { ...cfg }, lit: walk?.current()?.dataset?.act || null, news: !!index }),
      init() {
        mount.innerHTML = `<link rel="stylesheet" href="${esc(new URL('../stranded.css', import.meta.url).href)}"><div class="st" role="group" aria-label="${TITLE}"></div>`;
        root = mount.querySelector('.st');
        root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('keydown', onKey);
        walk = createControlWalk(root);
        offs.push(bindWalk(bus, TYPE, walk));
        read(state?.get?.()); render();
        offs.push(state?.subscribe?.((row) => { const now = shape(); read(row); if (shape() !== now) { facts = null; render(); } }));
        words.load().then(() => { facts = null; }).catch(() => {});
        offs.push(words.subscribe(() => { facts = null; if (page === 'place') render(); }));
        Promise.resolve().then(ctx.getIndex || sharedResearch).then((ix) => { index = ix; if (!dead && g && page === 'place') render(); }, (err) => console.warn('stranded: the news', err));
      },
      onHide() { try { state?.flush?.(); } catch { /* nothing to do */ } },
      destroy() {
        dead = true;
        for (const off of offs) { try { off?.(); } catch { /* gone */ } }
        try { walk?.destroy(); words.destroy(); } catch { /* gone */ }
        root?.removeEventListener('click', onClick); root?.removeEventListener('input', onInput); root?.removeEventListener('keydown', onKey);
        try { if (spoken && ctx.output?.cancel) ctx.output.cancel(spoken); } catch { /* gone */ }
        mount.innerHTML = '';
      },
    };
  },
);
