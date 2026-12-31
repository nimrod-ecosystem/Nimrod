// modules/dice.js — DICE, on any dashboard: press to roll, or wire anything to it (row 2.878, beta). The dice are ../dice_face.js, and a game can use those by themselves.
//
// It rolls, and says what it rolled. It keeps no score and knows no turns: wire what it sends to something that does.
import { registerModule } from '../module.js';
import { createPorts } from '../ports.js';
import { reducedMotionOf } from '../game_kit.js';
import { DICE_CSS, DICE_LOOKS, DICE_MOST, DICE_SIDES, dieHtml, lookOfDice, rollDice, rollWords } from '../dice_face.js';
import { esc } from '../esc.js';
import { addShelf } from '../inventory.js';

export const DICE_PORTS = [
  { id: 'rolled', direction: 'out', class: 'event', type: 'number', label: 'What it rolled' },
  { id: 'highest', direction: 'out', class: 'event', type: 'signal', label: 'It rolled the highest there is' },
  { id: 'lowest', direction: 'out', class: 'event', type: 'signal', label: 'It rolled the lowest there is' },
  { id: 'roll', direction: 'in', class: 'event', type: 'signal', label: 'Roll' },
];
export const DICE_SETTINGS = [
  { key: 'dice', label: 'How many dice', kind: 'number', default: 1, min: 1, max: DICE_MOST, step: 1, level: 'essential' },
  { key: 'sides', label: 'Sides on each', kind: 'choice', default: 6, level: 'essential', options: DICE_SIDES.map((n) => ({ value: n, label: String(n) })) },
  { key: 'look', label: 'Which set', kind: 'choice', default: 'paper', level: 'essential', options: DICE_LOOKS.map(([value, label]) => ({ value, label })) },
  // On. FOR: across a table or a room, the number is hard to see. AGAINST: a wire can roll it often. So a new roll stops the last one's words.
  { key: 'sayIt', label: 'Say what it rolled', default: true, level: 'standard', onLabel: 'Aloud', offLabel: 'Only show it' },
];
/** The settings in force, every value checked. PURE. */
export function diceConfig(s) {
  const r = s && typeof s === 'object' ? s : {}, n = Math.round(Number(r.dice));
  return { dice: n >= 1 && n <= DICE_MOST ? n : 1, sides: DICE_SIDES.includes(Number(r.sides)) ? Number(r.sides) : 6, look: lookOfDice(r.look), sayIt: r.sayIt !== false };
}

const CSS = `${DICE_CSS}
.dc{height:100%;box-sizing:border-box;padding:8px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(6px,3cqmin,20px);container-type:size;color:var(--text);text-align:center;overflow:hidden}
.dc-row{display:flex;flex-wrap:nowrap;justify-content:center;gap:2cqw;--die:min(calc(84cqw / var(--n)), 44cqh, 220px)}
.dc-say{margin:0;font-size:clamp(14px,7cqmin,34px);line-height:1.2;font-weight:700;color:var(--text-strong,var(--text))}
@container (max-height:190px){.dc-say{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}}`;

// ---- their shelf in the inventory (row 2.896): every set, in every size there is ----
const STYLE_ID = 'dice-shelf-style';
/** 'ink.20' as a drawing, showing its highest side, or '' for a die there is none of. As big as whatever it is put in. */
export function drawDie(name) {
  const [look, n] = String(name).split('.'), sides = Number(n);
  if (!DICE_LOOKS.some(([id]) => id === look) || !DICE_SIDES.includes(sides) || typeof document === 'undefined') return '';
  if (!document.getElementById(STYLE_ID)) document.head.append(Object.assign(document.createElement('style'), { id: STYLE_ID, textContent: DICE_CSS }));
  return `<span aria-hidden="true" style="display:grid;place-items:center;width:100%;height:100%;container-type:size;--die:100cqmin">${dieHtml(sides, { sides, look })}</span>`;
}
addShelf({ id: 'dice', title: 'Dice', about: 'Every set, in every size. The Dice panel rolls them.', draw: drawDie,
  things: () => DICE_LOOKS.flatMap(([look, group]) => DICE_SIDES.map((n) => ({ key: `dice:${look}.${n}`, label: `Die with ${n} sides`, group, art: `dice:${look}.${n}` }))) });

registerModule(
  { type: 'dice', title: 'Dice', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'Roll one to five dice, with 4 to 20 sides. Press it, or wire a button or anything else to it. It sends what it rolled.',
    ports: DICE_PORTS, settings: DICE_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx, rand = typeof ctx.rand === 'function' ? ctx.rand : Math.random, still = reducedMotionOf(ctx);
    let ports = null, off = null, last = null, said = null, cfg = diceConfig(), drawn = '';
    function paint(turning = false) {
      const row = mount.querySelector('[data-row]'); if (!row) return;
      const faces = last?.rolls || Array(cfg.dice).fill(null);
      row.style.setProperty('--n', faces.length);
      row.innerHTML = faces.map((n, index) => dieHtml(n, { sides: cfg.sides, look: cfg.look, index, turning: turning && !still() })).join('');
      mount.querySelector('[data-say]').textContent = last ? rollWords(last) : 'Not rolled yet';
    }
    function roll() {
      last = rollDice(cfg, rand); paint(true);
      if (cfg.sayIt && ctx.output?.say) {
        try { if (said) ctx.output.cancel?.(said); said = ctx.output.say(rollWords(last), { source: 'dice' }); } catch (err) { console.error('dice: say', err); }
      }
      ports?.emit('rolled', last.total);
      if (last.total === cfg.dice * cfg.sides) ports?.emit('highest');
      if (last.total === cfg.dice) ports?.emit('lowest');
    }
    function settle(s) {
      cfg = diceConfig(s); const key = `${cfg.dice}/${cfg.sides}`;
      if (key !== drawn) { drawn = key; last = null; }      // other dice: what these showed was not rolled on them
      paint();
    }
    return {
      init() {
        mount.innerHTML = `<style>${CSS}</style><div class="dc"><div class="dc-row" data-row></div><p class="dc-say" role="status" data-say></p><button type="button" class="n-btn is-game" data-roll>${esc('Roll')}</button></div>`;
        mount.querySelector('[data-roll]').addEventListener('click', roll);
        settle(state?.get?.()); off = state?.subscribe?.(settle);
        bus.subscribe('dice/select', roll);
        if (!ctx.rootBus) return;
        ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: DICE_PORTS } });
        ports.on('roll', (_, env) => { if (env.edge !== 'release') roll(); });
      },
      onResize() {},
      onHide() {},
      destroy() { ports?.dispose(); ports = null; try { off?.(); if (said) ctx.output?.cancel?.(said); } catch { /* gone */ } mount.innerHTML = ''; },
    };
  },
);
